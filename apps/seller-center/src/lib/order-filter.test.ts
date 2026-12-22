import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { SellerOrder } from '@atlas/contracts';
import {
  defaultTab,
  filterOrders,
  MAX_HISTORY_PAGES,
  parsePages,
  parseTab,
} from './order-filter.ts';

const order = (
  id: string,
  status: SellerOrder['status'],
  name: string,
  phone: string,
  title: string,
) =>
  ({
    id,
    status,
    deliveryContact: { recipientName: name, phone, addressLine: '1 rue', city: 'Alger' },
    snapshot: { items: [{ title: { fr: title, ar: 'منتج' } }] },
  }) as unknown as SellerOrder;

const orders = [
  order(
    'aaaa1111-0000-4000-8000-000000000001',
    'AWAITING_SELLER',
    'Amina Benali',
    '+213555000111',
    'Friteuse sans huile',
  ),
  order(
    'bbbb2222-0000-4000-8000-000000000002',
    'SHIPPED',
    'Yacine Haddad',
    '0661 22 33 44',
    'Théière en cuivre',
  ),
  order(
    'cccc3333-0000-4000-8000-000000000003',
    'DELIVERED',
    'Nadia K.',
    '0770998877',
    'Friteuse XL',
  ),
];

test('tabs group statuses and count every tab', () => {
  const result = filterOrders(orders, 'accept', '');
  assert.deepEqual(
    result.items.map((o) => o.id.slice(0, 4)),
    ['aaaa'],
  );
  assert.deepEqual(result.counts, { all: 3, accept: 1, ship: 0, shipped: 1, closed: 1 });
  assert.equal(parseTab('nope'), undefined);
  assert.equal(parseTab('closed'), 'closed');
  // Links saved before the split (« À traiter ») open « À accepter ».
  assert.equal(parseTab('todo'), 'accept');
});

test('without a tab in the address, the first step with orders opens', () => {
  assert.equal(defaultTab({ all: 4, accept: 1, ship: 2, shipped: 1, closed: 0 }), 'accept');
  assert.equal(defaultTab({ all: 3, accept: 0, ship: 2, shipped: 1, closed: 0 }), 'ship');
  assert.equal(defaultTab({ all: 1, accept: 0, ship: 0, shipped: 0, closed: 1 }), 'all');
});

test('search covers name (accents ignored), phone digits, order number and product', () => {
  assert.deepEqual(
    filterOrders(orders, 'all', 'theiere').items.map((o) => o.id.slice(0, 4)),
    ['bbbb'],
  );
  assert.deepEqual(
    filterOrders(orders, 'all', '661 22').items.map((o) => o.id.slice(0, 4)),
    ['bbbb'],
  );
  assert.deepEqual(
    filterOrders(orders, 'all', 'cccc33').items.map((o) => o.id.slice(0, 4)),
    ['cccc'],
  );
  assert.deepEqual(filterOrders(orders, 'all', 'friteuse').counts, {
    all: 2,
    accept: 1,
    ship: 0,
    shipped: 0,
    closed: 1,
  });
  assert.deepEqual(filterOrders(orders, 'all', 'amina').items.length, 1);
});

test('history pages from the address stay between 1 and 10', () => {
  assert.equal(parsePages(undefined), 1);
  assert.equal(parsePages('3'), 3);
  assert.equal(parsePages('0'), 1);
  assert.equal(parsePages('99'), MAX_HISTORY_PAGES);
  assert.equal(parsePages('2x'), 1);
  assert.equal(parsePages(['2']), 1);
});

test('« À accepter » lists the earliest deadline first without changing history', () => {
  const base = order('base', 'AWAITING_SELLER', 'Amina', '0661000000', 'Produit');
  const preparing = { ...base, id: 'preparing', status: 'PREPARING' as const };
  const later = { ...base, id: 'later', acceptanceDeadline: '2026-12-05T12:00:00Z' };
  const earlier = { ...base, id: 'earlier', acceptanceDeadline: '2026-12-04T12:00:00Z' };
  const source = [preparing, later, earlier];
  assert.deepEqual(
    filterOrders(source, 'accept', '').items.map((item) => item.id),
    ['earlier', 'later'],
  );
  assert.deepEqual(
    filterOrders(source, 'ship', '').items.map((item) => item.id),
    ['preparing'],
  );
  assert.deepEqual(
    filterOrders(source, 'all', '').items.map((item) => item.id),
    ['preparing', 'later', 'earlier'],
  );
  assert.equal(source[0], preparing);
});
