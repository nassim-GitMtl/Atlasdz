import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CONTACT_TOPICS, contactMissing, orderChoices, topicLabel } from './team-tickets';

test('a customer picks one of four topics', () => {
  assert.deepEqual(CONTACT_TOPICS, ['ORDER', 'SHOP', 'SELL', 'OTHER']);
  assert.equal(topicLabel('fr', 'SELL'), 'Vendre sur Atlas DZ');
  assert.equal(topicLabel('en', 'OTHER'), 'Other');
});

test('the send button says what is missing', () => {
  assert.equal(contactMissing('fr', null, 'Bonjour à vous'), 'Choisissez un sujet');
  assert.equal(contactMissing('fr', 'ORDER', 'Oui'), 'Écrivez au moins 5 caractères');
  assert.equal(contactMissing('fr', 'ORDER', 'Pas encore reçu'), null);
});

test('the order picker lists each shop parcel, newest first', () => {
  const choices = orderChoices(
    [
      {
        sellerOrders: [
          {
            id: 'aaaaaaaa-1111',
            createdAt: '2026-12-01T10:00:00Z',
            snapshot: { sellerName: 'Dar Bazar' },
          },
        ],
      },
      {
        sellerOrders: [
          {
            id: 'bbbbbbbb-2222',
            createdAt: '2026-12-20T10:00:00Z',
            snapshot: { sellerName: 'Test' },
          },
        ],
      },
    ],
    'fr',
  );
  assert.deepEqual(
    choices.map((choice) => choice.id),
    ['bbbbbbbb-2222', 'aaaaaaaa-1111'],
  );
  assert.match(choices[0]!.label, /^#BBBBBBBB · .+ · Test$/);
});
