import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { connectBody, courierChoice, sharedPrices, wilayaSaves } from './delivery-setup';
import type { SellerDeliveryRate } from './types';

const rate = (id: string, over: Partial<SellerDeliveryRate> = {}): SellerDeliveryRate =>
  ({
    id: `r-${id}`,
    sellerId: 's',
    destination: { id, kind: 'WILAYA' },
    version: 3,
    enabled: true,
    shippingFeeMinor: 60_000,
    stopDeskFeeMinor: 40_000,
    codCollector: 'SELLER',
    updatedAt: '2026-12-22T10:00:00.000Z',
    ...over,
  }) as SellerDeliveryRate;

describe('delivery setup', () => {
  it('courierChoice: the connected courier, Anderson by its address, Yalidine first, else Autre', () => {
    assert.equal(courierChoice([]), 'other');
    assert.equal(
      courierChoice([{ provider: 'ecotrack', host: 'anderson.ecotrack.dz' }]),
      'anderson',
    );
    assert.equal(courierChoice([{ provider: 'ecotrack', host: 'dhd.ecotrack.dz' }]), 'ecotrack');
    assert.equal(
      courierChoice([
        { provider: 'ecotrack', host: 'dhd.ecotrack.dz' },
        { provider: 'yalidine', host: null },
      ]),
      'yalidine',
    );
  });

  it('connectBody: what the API takes, or null while a field is missing', () => {
    assert.deepEqual(connectBody('anderson', { token: ' abcdefgh12 ' }), {
      provider: 'ecotrack',
      host: 'anderson.ecotrack.dz',
      token: 'abcdefgh12',
    });
    assert.equal(connectBody('anderson', { token: 'short' }), null);
    assert.deepEqual(connectBody('ecotrack', { host: ' DHD.ecotrack.dz ', token: 'abcdefgh' }), {
      provider: 'ecotrack',
      host: 'dhd.ecotrack.dz',
      token: 'abcdefgh',
    });
    assert.equal(connectBody('ecotrack', { host: 'dhd.com', token: 'abcdefgh' }), null);
    assert.deepEqual(
      connectBody('yalidine', { apiId: ' 1234 ', token: 'abcdefgh', fromWilayaCode: '16' }),
      { provider: 'yalidine', apiId: '1234', token: 'abcdefgh', fromWilayaCode: '16' },
    );
    assert.equal(connectBody('yalidine', { apiId: '1234', token: 'abcdefgh' }), null);
    assert.equal(connectBody('other', { token: 'abcdefgh' }), null);
  });

  it('sharedPrices: the two prices every switched-on wilaya shares, if they all do', () => {
    const same = [rate('a'), rate('b'), rate('c', { enabled: false, shippingFeeMinor: 1 })];
    assert.equal(sharedPrices(same)?.shippingFeeMinor, 60_000);
    assert.equal(sharedPrices([rate('a'), rate('b', { stopDeskFeeMinor: 30_000 })]), undefined);
    assert.equal(sharedPrices([]), undefined);
  });

  it('wilayaSaves: only the wilayas whose prices changed, keeping the rest of each rate', () => {
    const rates = [rate('a'), rate('b', { codCollector: 'SELLER_COURIER', version: 7 })];
    assert.deepEqual(
      wilayaSaves(rates, {
        a: { home: '600', desk: '400' },
        b: { home: '650', desk: '400' },
      }),
      [
        {
          destinationId: 'b',
          body: {
            expectedVersion: 7,
            enabled: true,
            shippingFeeMinor: 65_000,
            codCollector: 'SELLER_COURIER',
          },
        },
      ],
    );
  });

  it('wilayaSaves: an emptied office price stops office delivery; a new wilaya starts at version 0', () => {
    assert.deepEqual(wilayaSaves([rate('a')], { a: { home: '600', desk: '' } }), [
      {
        destinationId: 'a',
        body: {
          expectedVersion: 3,
          enabled: true,
          shippingFeeMinor: 60_000,
          codCollector: 'SELLER',
          stopDeskFeeMinor: null,
        },
      },
    ]);
    assert.deepEqual(wilayaSaves([], { n: { home: '500', desk: '300' } }), [
      {
        destinationId: 'n',
        body: {
          expectedVersion: 0,
          enabled: true,
          shippingFeeMinor: 50_000,
          codCollector: 'SELLER',
          stopDeskFeeMinor: 30_000,
        },
      },
    ]);
  });

  it('wilayaSaves: invalid when a price is not a number of dinars', () => {
    assert.equal(wilayaSaves([rate('a')], { a: { home: '', desk: '400' } }), 'invalid');
    assert.equal(wilayaSaves([rate('a')], { a: { home: '600', desk: 'abc' } }), 'invalid');
  });
});
