import assert from 'node:assert/strict';
import { test } from 'node:test';
import { contactTopics, orderChoices } from './contact-copy.ts';

test('four topics, in the visitor’s language', () => {
  assert.deepEqual(
    contactTopics('fr').map((t) => t.label),
    ['Une commande', 'Une boutique', 'Vendre sur Atlas DZ', 'Autre chose'],
  );
  assert.equal(contactTopics('en')[2]?.value, 'SELL');
});

test('each shop of an order is one choice, newest first, with its reference', () => {
  const choices = orderChoices(
    [
      {
        sellerOrders: [
          {
            id: 'a41f09c2-0000-4000-8000-000000000000',
            createdAt: '2026-12-18T10:00:00.000Z',
            snapshot: { sellerName: 'Atlas Import' },
          },
        ],
      },
    ],
    'fr',
  );
  assert.equal(choices.length, 1);
  assert.equal(choices[0]?.id, 'a41f09c2-0000-4000-8000-000000000000');
  assert.match(choices[0]?.label ?? '', /^#A41F09C2 · .+ · Atlas Import$/);
});
