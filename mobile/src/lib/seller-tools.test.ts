import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  dailySales,
  deliveredSince,
  deliverySlip,
  earliestDeadline,
  loadSellerOrders,
  lowStock,
  matchesOrder,
  mergeOrders,
  nextCursor,
  olderOrdersPath,
} from './seller-tools';
import { strings } from './strings';
import type { SellerOffer, SellerOrder } from './types';

const order = (overrides: Partial<SellerOrder> = {}): SellerOrder =>
  ({
    id: 'a1b2c3d4-0000-4000-8000-000000000001',
    status: 'DELIVERED',
    createdAt: '2026-11-10T09:00:00.000Z',
    paymentState: 'CASH_ON_DELIVERY',
    deliveryContact: {
      recipientName: 'Karim B.',
      phone: '0555 66 77 88',
      addressLine: '4 rue des Jasmins',
      city: 'Blida',
    },
    snapshot: {
      items: [{ title: { fr: 'Friteuse', ar: 'مقلاة' }, quantity: 2 }],
      totalMinor: 1300000,
    },
    shipment: { carrier: 'Yalidine', trackingReference: 'YAL-1' },
    history: [{ status: 'DELIVERED', occurredAt: '2026-11-12T10:00:00.000Z' }],
    ...overrides,
  }) as unknown as SellerOrder;

describe('seller tools', () => {
  it('counts orders confirmed delivered in the last 30 days only', () => {
    const now = new Date('2026-11-15T12:00:00.000Z');
    const old = order({
      history: [{ status: 'DELIVERED', occurredAt: '2026-10-01T10:00:00.000Z' }],
    } as Partial<SellerOrder>);
    const reported = order({ status: 'DELIVERY_REPORTED' } as Partial<SellerOrder>);
    assert.deepEqual(deliveredSince([order(), old, reported], now), {
      count: 1,
      totalMinor: 1300000,
    });
  });
  it('gives the soonest acceptance deadline of waiting orders', () => {
    const waiting = (acceptanceDeadline: string) =>
      order({ status: 'AWAITING_SELLER', acceptanceDeadline } as Partial<SellerOrder>);
    assert.equal(
      earliestDeadline([
        waiting('2026-11-15T11:56:00.000Z'),
        waiting('2026-11-15T11:13:00.000Z'),
        order(),
      ]),
      '2026-11-15T11:13:00.000Z',
    );
    assert.equal(earliestDeadline([order()]), null);
  });
  it('flags approved offers running out, emptiest first', () => {
    const offer = (id: string, availableQuantity: number, status = 'APPROVED') =>
      ({ id, availableQuantity, status }) as unknown as SellerOffer;
    assert.deepEqual(
      lowStock([offer('a', 3), offer('b', 0), offer('c', 9), offer('d', 1, 'PENDING_REVIEW')]).map(
        (o) => o.id,
      ),
      ['b', 'a'],
    );
  });
  it('finds orders by name, phone digits or order number', () => {
    assert.ok(matchesOrder(order(), 'karim'));
    assert.ok(matchesOrder(order(), '0555667'));
    assert.ok(matchesOrder(order(), 'A1B2'));
    assert.ok(matchesOrder(order(), ''));
    assert.ok(!matchesOrder(order(), 'amina'));
    assert.ok(!matchesOrder(order(), '05'));
  });
  it('sums confirmed deliveries per day over the last two weeks', () => {
    const days = dailySales(
      [order(), order({ status: 'SHIPPED' } as Partial<SellerOrder>)],
      new Date(2026, 10, 13, 15),
    );
    assert.equal(days.length, 14);
    assert.equal(days.at(-1)?.day, '2026-11-13');
    assert.equal(
      days.reduce((sum, d) => sum + d.totalMinor, 0),
      1300000,
    );
  });
  it('writes a delivery slip with what the courier must collect', () => {
    const slip = deliverySlip(order(), strings.fr.slip, 'fr');
    assert.match(slip, /Karim B\./u);
    assert.match(slip, /0555 66 77 88/u);
    assert.match(slip, /Friteuse × 2/u);
    assert.match(slip, /À encaisser à la livraison : 13\s?000\sDA/u);
    assert.match(slip, /Yalidine YAL-1/u);
    const test = deliverySlip(
      order({ paymentState: 'NOT_APPLICABLE_TEST' }),
      strings.fr.slip,
      'fr',
    );
    assert.match(test, /rien à encaisser/u);
  });

  it('deducts the received preorder deposit and omits missing street fields on the slip', () => {
    const slip = deliverySlip(
      order({
        deliveryContact: { recipientName: 'TEST Import', phone: '0555000000' },
        preorderImport: { depositMinor: 300000 } as SellerOrder['preorderImport'],
      }),
      strings.fr.slip,
      'fr',
    ).replace(/\s/g, '');
    assert.match(slip, /Acomptedéjàreçu:3.?000/);
    assert.match(slip, /Àencaisseràlalivraison:10.?000/);
    assert.doesNotMatch(slip, /undefined|null/);
  });
});

describe('seller order list', () => {
  const id = (n: number) => `a1b2c3d4-0000-4000-8000-${String(n).padStart(12, '0')}`;
  it('keeps open orders older than the latest page, once each, newest first', async () => {
    const old = order({ id: id(1), status: 'ACCEPTED', createdAt: '2026-01-02T09:00:00.000Z' });
    const recent = order({
      id: id(2),
      status: 'AWAITING_SELLER',
      createdAt: '2026-11-20T09:00:00.000Z',
    });
    const closed = order({ id: id(3), status: 'DELIVERED', createdAt: '2026-11-21T09:00:00.000Z' });
    const asked: string[] = [];
    const result = await loadSellerOrders(async (path) => {
      asked.push(path);
      return { items: path.includes('status=') ? [recent, old] : [closed, recent] };
    });
    assert.deepEqual(
      result.items.map((item) => item.id),
      [id(3), id(2), id(1)],
    );
    assert.ok(
      asked.some((path) =>
        /status=AWAITING_SELLER,ACCEPTED,PREPARING,SHIPPED,DELIVERY_REPORTED&limit=500$/.test(path),
      ),
    );
    assert.ok(asked.includes('/api/v1/seller/orders?limit=100'));
    assert.equal(result.cursor, null);
  });
  it('continues the history after the last order of a full page', async () => {
    const page = Array.from({ length: 100 }, (_, n) =>
      order({ id: id(100 + n), status: 'DELIVERED' }),
    );
    const result = await loadSellerOrders(async (path) => ({
      items: path.includes('status=') ? [] : page,
    }));
    assert.equal(result.cursor, id(199));
    assert.equal(olderOrdersPath(id(199)), `/api/v1/seller/orders?limit=100&before=${id(199)}`);
    assert.equal(nextCursor(page.slice(0, 99)), null);
  });
  it('keeps the first copy when an order appears twice', () => {
    const first = order({ id: id(4), status: 'SHIPPED' });
    const stale = order({ id: id(4), status: 'ACCEPTED' });
    assert.equal(mergeOrders([first], [stale])[0]?.status, 'SHIPPED');
  });
});
