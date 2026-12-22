import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CreateCheckoutQuoteInputSchema, SellerOrderSnapshotSchema } from '../src/orders.js';
import { SetAllWilayaRatesInputSchema, ShopDesksSchema } from '../src/delivery.js';

const id = 'd5555555-5555-4555-8555-555555555555';
const name = { fr: 'Alger', ar: 'الجزائر', en: 'Algiers' };
const quote = {
  expectedCartVersion: 1,
  destinationId: id,
  deliveryContact: { recipientName: 'Test Client', phone: '0555000000' },
  deliveryMode: 'STOP_DESK',
};
const desk = { id: '16101', name: 'Agence Bab Ezzouar', address: null, communeName: 'Bab Ezzouar' };

test('the customer may send one desk per shop with a quote', () => {
  const ok = CreateCheckoutQuoteInputSchema.safeParse({
    ...quote,
    deskChoices: [{ sellerId: id, deskId: '16101' }],
  });
  assert.equal(ok.success, true, JSON.stringify(ok.error?.issues));
  const bad = CreateCheckoutQuoteInputSchema.safeParse({
    ...quote,
    deskChoices: [{ sellerId: id, deskId: 'a b' }],
  });
  assert.equal(bad.success, false);
});

test('a seller order keeps the desk the customer picked', () => {
  const rate = SellerOrderSnapshotSchema.shape.deliveryRate.unwrap();
  const parsed = rate.safeParse({
    id,
    version: 1,
    destination: { id, datasetVersionId: id, code: '1601', name, dataClass: 'reference' },
    codCollector: 'SELLER',
    mode: 'STOP_DESK',
    desk: { ...desk, provider: 'yalidine' },
  });
  assert.equal(parsed.success, true, JSON.stringify(parsed.error?.issues));
});

test('the shop desk list has a known scope', () => {
  assert.equal(
    ShopDesksSchema.safeParse({ connected: true, scope: 'COMMUNE', items: [desk] }).success,
    true,
  );
  assert.equal(
    ShopDesksSchema.safeParse({ connected: true, scope: 'CITY', items: [] }).success,
    false,
  );
});

test('the same price everywhere takes a home fee and an optional desk fee', () => {
  assert.equal(
    SetAllWilayaRatesInputSchema.safeParse({ homeFeeMinor: 60000, deskFeeMinor: null }).success,
    true,
  );
  assert.equal(
    SetAllWilayaRatesInputSchema.safeParse({ homeFeeMinor: -1, deskFeeMinor: 0 }).success,
    false,
  );
});
