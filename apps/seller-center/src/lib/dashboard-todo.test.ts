import assert from 'node:assert/strict';
import { test } from 'node:test';
import { orderTone, todoHref, todoTiles } from './dashboard-todo.ts';

test('the four « À faire maintenant » cards come from real counts', () => {
  const tiles = todoTiles({
    toAccept: 2,
    toShip: 3,
    unread: 1,
    lowStock: [{ title: 'Sweat · Vert · XL', left: 1 }],
  });
  assert.deepEqual(
    tiles.map((tile) => [tile.key, tile.count, tile.warn]),
    [
      ['accept', 2, false],
      ['ship', 3, false],
      ['messages', 1, false],
      ['stock', 1, true],
    ],
  );
  assert.equal(tiles[3]?.detail, 'Sweat · Vert · XL');
});

test('a count that could not be read is left out, never shown as 0', () => {
  const tiles = todoTiles({ toAccept: 0, toShip: 0, unread: null, lowStock: [] });
  assert.deepEqual(
    tiles.map((tile) => tile.key),
    ['accept', 'ship'],
  );
});

test('parcels to collect have a card, in red when some are late', () => {
  const card = (returning: number, late: number) =>
    todoTiles({
      toAccept: 0,
      toShip: 0,
      unread: null,
      lowStock: [],
      returns: { returning, late },
    }).find((tile) => tile.key === 'returns');
  assert.equal(card(0, 0), undefined);
  assert.deepEqual(card(2, 0), { key: 'returns', count: 2, warn: false });
  assert.equal(card(2, 1)?.warn, true);
  assert.equal(todoHref('returns', 'fr'), '/returns?lang=fr');
});

test('each order status has a colour family', () => {
  assert.equal(orderTone('AWAITING_SELLER'), 'blue');
  assert.equal(orderTone('PREPARING'), 'amber');
  assert.equal(orderTone('SHIPPED'), 'violet');
  assert.equal(orderTone('DELIVERED'), 'green');
  assert.equal(orderTone('REJECTED'), 'grey');
});

test('each card opens its page in the chosen language, tab included', () => {
  assert.equal(todoHref('accept', 'ar'), '/orders?lang=ar&tab=accept');
  assert.equal(todoHref('ship', 'fr'), '/orders?lang=fr&tab=ship');
  assert.equal(todoHref('messages', 'en'), '/messages?lang=en');
  assert.equal(todoHref('stock', 'fr'), '/offers?lang=fr');
});
