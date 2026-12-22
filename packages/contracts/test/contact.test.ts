import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CreateContactInputSchema, TeamTicketSchema } from '../src/index.js';

const id = '11111111-1111-4111-8111-111111111111';

test('a customer writes about an order, a shop, selling or anything else', () => {
  assert.equal(
    CreateContactInputSchema.safeParse({ topic: 'SELL', body: 'Je veux vendre à Oran.' }).success,
    true,
  );
  assert.equal(
    CreateContactInputSchema.safeParse({ topic: 'ORDER', body: 'Pas reçu', sellerOrderId: id })
      .success,
    true,
  );
  assert.equal(
    CreateContactInputSchema.safeParse({ topic: 'PAYMENTS', body: 'Bonjour' }).success,
    false,
  );
  assert.equal(CreateContactInputSchema.safeParse({ topic: 'OTHER', body: 'Oui' }).success, false);
});

test('a request belongs to a shop or to a customer', () => {
  const base = {
    id,
    topic: 'SELL',
    subject: 'Je veux vendre',
    status: 'OPEN',
    startedBy: 'CUSTOMER',
    createdAt: '2026-12-22T10:00:00.000Z',
    updatedAt: '2026-12-22T10:00:00.000Z',
    last: { body: 'Je veux vendre', author: 'CUSTOMER', photo: false },
    unread: false,
    sellerOrderId: null,
  };
  assert.equal(
    TeamTicketSchema.safeParse({
      ...base,
      shop: null,
      customer: { id, label: 'amine@example.com', orders: 0 },
    }).success,
    true,
  );
});
