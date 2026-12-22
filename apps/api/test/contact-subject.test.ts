import assert from 'node:assert/strict';
import { test } from 'node:test';
import { contactSubject } from '../src/support/team-tickets.js';

test('the subject is the first words of the message, 3 to 81 characters', () => {
  assert.equal(contactSubject('  Bonjour,\n  ma commande ?  '), 'Bonjour, ma commande ?');
  const long = contactSubject('mot '.repeat(60));
  assert.ok(long.length <= 81 && long.endsWith('…'));
});

test('an emoji is never cut in half', () => {
  const subject = contactSubject(`${'a'.repeat(79)}😀 et la suite du message`);
  assert.equal(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/.test(subject), false);
});
