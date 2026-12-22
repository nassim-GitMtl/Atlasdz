import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { DeliveryDestination, SellerDeliveryRate } from './types';
import { cleanPhone, deliveryPlaces, orderTotals, stockChange } from './shop-order';

const wilaya = {
  id: '00000000-0000-4000-8000-000000000016',
  code: '16',
  name: { fr: 'Alger' },
};
const commune = (id: string, name: string) =>
  ({
    id,
    datasetVersionId: id,
    code: name,
    name: { fr: name },
    dataClass: 'reference',
    kind: 'COMMUNE',
    wilaya,
  }) as DeliveryDestination;
const rate = (destination: unknown, extra: Partial<SellerDeliveryRate>) =>
  ({ enabled: true, shippingFeeMinor: 50000, destination, ...extra }) as SellerDeliveryRate;

test('lists the communes the shop delivers to, with home and office fees', () => {
  const a = commune('00000000-0000-4000-8000-00000000000a', 'Bab Ezzouar');
  const b = commune('00000000-0000-4000-8000-00000000000b', 'Hydra');
  const c = commune('00000000-0000-4000-8000-00000000000c', 'Kouba');
  const places = deliveryPlaces(
    [a, b, c],
    [
      rate(a, {}),
      rate(b, { useWilayaRate: true }),
      rate({ ...wilaya, kind: 'WILAYA' }, { shippingFeeMinor: 60000, stopDeskFeeMinor: 30000 }),
    ],
    'fr',
  );
  assert.deepEqual(
    places.map((p) => [p.name, p.homeMinor, p.deskMinor]),
    [
      ['Bab Ezzouar', 50000, 30000],
      ['Hydra', 60000, 30000],
      // No commune rate: no home delivery there, only the wilaya's office.
      ['Kouba', null, 30000],
    ],
  );
});

test('works out the amount to collect as the API does', () => {
  const lines = [
    { offerId: 'a', packSize: 3, quantity: 1, unitPriceMinor: 200000 },
    { offerId: 'b', packSize: 1, quantity: 1, unitPriceMinor: 180000 },
  ];
  assert.deepEqual(orderTotals(lines, { kind: 'AMOUNT', value: 30000 }, 50000), {
    itemsMinor: 380000,
    discountMinor: 30000,
    totalMinor: 400000,
  });
  assert.equal(orderTotals(lines, { kind: 'PERCENT', value: 10 }, 0).totalMinor, 342000);
  assert.equal(orderTotals(lines, { kind: 'AMOUNT', value: 9_999_999 }, 0).totalMinor, 0);
});

test('counts the stock an edit gives back or takes, in pieces', () => {
  assert.deepEqual(
    stockChange(
      [
        { offerId: 'a', packSize: 3, quantity: 1, unitPriceMinor: 1 },
        { offerId: 'b', packSize: 1, quantity: 2, unitPriceMinor: 1 },
      ],
      [
        { offerId: 'a', packSize: 3, quantity: 2, unitPriceMinor: 1 },
        { offerId: 'c', packSize: 1, quantity: 1, unitPriceMinor: 1 },
      ],
    ),
    [
      { offerId: 'a', pieces: -3 },
      { offerId: 'b', pieces: 2 },
      { offerId: 'c', pieces: -1 },
    ],
  );
  assert.equal(cleanPhone('0555 12-34.56'), '0555123456');
});

test('reads the office the customer picked (livraison simple)', async () => {
  const { customerDesk } = await import('./shop-order');
  const desk = {
    id: '160101',
    name: 'Agence Bab Ezzouar',
    address: 'Cité 5 juillet',
    communeName: 'Bab Ezzouar',
    provider: 'yalidine' as const,
  };
  assert.deepEqual(customerDesk({ deliveryRate: { mode: 'STOP_DESK', desk } }), {
    name: 'Agence Bab Ezzouar',
    address: 'Cité 5 juillet',
  });
  assert.equal(customerDesk({ deliveryRate: { mode: 'STOP_DESK' } }), null);
  assert.equal(customerDesk({}), null);
});

test('the one-tap Yalidine button shows only for an open order with a picked desk', async () => {
  const { oneTapYalidine } = await import('./shop-order');
  const snapshot = {
    deliveryRate: {
      mode: 'STOP_DESK' as const,
      desk: { name: 'Agence Bab Ezzouar', address: null },
    },
  };
  assert.equal(oneTapYalidine({ status: 'ACCEPTED', snapshot }, ['yalidine'], false), true);
  assert.equal(oneTapYalidine({ status: 'PREPARING', snapshot }, ['yalidine'], false), true);
  assert.equal(oneTapYalidine({ status: 'SHIPPED', snapshot }, ['yalidine'], false), false);
  assert.equal(oneTapYalidine({ status: 'ACCEPTED', snapshot }, ['ecotrack'], false), false);
  assert.equal(oneTapYalidine({ status: 'ACCEPTED', snapshot }, ['yalidine'], true), false);
  assert.equal(
    oneTapYalidine(
      { status: 'ACCEPTED', snapshot: { deliveryRate: { mode: 'STOP_DESK' } } },
      ['yalidine'],
      false,
    ),
    false,
  );
});
