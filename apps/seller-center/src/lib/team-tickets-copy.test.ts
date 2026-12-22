import assert from 'node:assert/strict';
import { test } from 'node:test';
import { requester, topicLabel } from './team-tickets-copy.ts';

test('the team sees who wrote: the shop, or the customer with their order count', () => {
  const shop = { shop: { id: 'x', name: 'Dar Bazar', slug: 'dar-bazar' }, customer: null };
  assert.equal(requester('fr', shop), 'Dar Bazar');
  const client = { shop: null, customer: { id: 'y', label: 'amine@example.com', orders: 2 } };
  assert.equal(requester('fr', client), 'Client · amine@example.com · 2 commandes');
  assert.equal(
    requester('en', { shop: null, customer: { id: 'y', label: '+213550000021', orders: 0 } }),
    'Customer · +213550000021 · 0 orders',
  );
});

test('customer topics have their own words', () => {
  assert.equal(topicLabel('fr', 'SELL'), 'Vendre sur Atlas DZ');
  assert.equal(topicLabel('fr', 'ORDER'), 'Une commande');
});
