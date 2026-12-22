import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CONTACT_TOPICS, contactMissing, topicLabel } from './team-tickets';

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
