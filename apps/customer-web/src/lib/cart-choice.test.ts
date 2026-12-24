import assert from 'node:assert/strict';
import { test } from 'node:test';

import { chosenLines, onlyParam, readOnly, toggleLater } from './cart-choice.ts';

const A = '00000000-0000-4000-8000-00000000000a';
const B = '00000000-0000-4000-8000-00000000000b';
const C = '00000000-0000-4000-8000-00000000000c';
const line = (offerId: string, state = 'AVAILABLE') => ({ offerId, state });

test('every product in stock is chosen until it is taken away', () => {
  const lines = [line(A), line(B), line(C, 'UNAVAILABLE')];
  assert.deepEqual(chosenLines(lines, new Set()), [lines[0], lines[1]]);
  assert.deepEqual(chosenLines(lines, new Set([A])), [lines[1]]);
});

test('the whole cart is ordered as before; a part names its products', () => {
  const lines = [line(A), line(B)];
  assert.equal(onlyParam(lines, lines), null);
  assert.equal(onlyParam(lines, lines.slice(0, 1)), A);
  // A sold-out product no longer blocks the others: it stays in the cart.
  assert.equal(onlyParam([...lines, line(C, 'UNAVAILABLE')], lines), `${A},${B}`);
});

test('the order page reads back only real ids', () => {
  assert.deepEqual(readOnly(`${A},${B}`), [A, B]);
  assert.equal(readOnly(undefined), null);
  assert.equal(readOnly('x,y'), null);
});

test('a tick puts a product aside, a second one takes it back', () => {
  assert.equal(toggleLater(new Set(), A), A);
  assert.equal(toggleLater(new Set([A]), B), `${A},${B}`);
  assert.equal(toggleLater(new Set([A]), A), '');
});
