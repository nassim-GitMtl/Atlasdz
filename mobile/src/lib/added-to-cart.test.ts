import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addedFirst, announceAdded, onAdded, payPath } from './added-to-cart';
import type { CartLine } from './types';

const line = (offerId: string, over: object = {}) =>
  ({ offerId, state: 'AVAILABLE', offer: { id: offerId }, ...over }) as unknown as CartLine;

test('what was just added comes first', () => {
  const ids = addedFirst([line('a'), line('b'), line('c')], 'c').map((item) => item.offerId);
  assert.deepEqual(ids, ['c', 'a', 'b']);
});

test('« Commander » goes to the checkout, or to the cart when a line needs a look', () => {
  assert.equal(payPath([line('a'), line('b')]), '/checkout');
  assert.equal(payPath([line('a'), line('b', { state: 'INSUFFICIENT_STOCK' })]), '/cart');
  // A pre-order: the cart shows the deposit and its delay first.
  const preorder = { offer: { id: 'b', preorder: { minDays: 10, maxDays: 20 } } };
  assert.equal(payPath([line('b', preorder)]), '/cart');
  assert.equal(payPath([]), '/cart');
});

test('the popup hears of an add until it is gone', () => {
  const heard: string[] = [];
  const stop = onAdded((offerId) => heard.push(offerId));
  announceAdded('a');
  stop();
  announceAdded('b');
  assert.deepEqual(heard, ['a']);
});
