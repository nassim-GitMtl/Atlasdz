import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ShopDeskService, pickDesks } from '../src/couriers/shop-desks.js';

const seller = 'd5555555-5555-4555-8555-555555555555';
const destination = 'e5555555-5555-4555-8555-555555555555';
const desks = [
  { id: '16201', name: 'Agence Rouiba', address: null, communeName: 'Rouiba' },
  {
    id: '16101',
    name: 'Agence Bab Ezzouar',
    address: 'Cité 5 Juillet',
    communeName: 'Bab Ezzouar',
  },
];

describe('pickDesks', () => {
  it('keeps the desks of the customer commune', () => {
    const picked = pickDesks(desks, 'bab ezzouar');
    assert.equal(picked.scope, 'COMMUNE');
    assert.deepEqual(
      picked.items.map((d) => d.id),
      ['16101'],
    );
  });
  it('falls back to every desk of the wilaya, sorted by name', () => {
    const picked = pickDesks(desks, 'Sidi Moussa');
    assert.equal(picked.scope, 'WILAYA');
    assert.deepEqual(
      picked.items.map((d) => d.id),
      ['16101', '16201'],
    );
  });
  it('says NONE when the wilaya has no desk', () => {
    assert.deepEqual(pickDesks([], 'Rouiba'), { connected: true, scope: 'NONE', items: [] });
  });
});

describe('ShopDeskService', () => {
  const place = async () => ({ communeName: 'Bab Ezzouar', wilayaCode: '16' });
  it('answers not connected when the shop has no Yalidine account', async () => {
    const service = new ShopDeskService(async () => null, place);
    assert.deepEqual(await service.list(seller, destination), {
      connected: false,
      scope: 'NONE',
      items: [],
    });
  });
  it('answers not connected when the courier fails', async () => {
    const service = new ShopDeskService(async () => {
      throw new Error('down');
    }, place);
    assert.equal((await service.list(seller, destination)).connected, false);
  });
  it('reads the courier once in ten minutes for a shop and wilaya', async () => {
    let calls = 0;
    let now = 0;
    const service = new ShopDeskService(
      async () => {
        calls += 1;
        return desks;
      },
      place,
      () => now,
    );
    await service.list(seller, destination);
    now = 9 * 60_000;
    await service.list(seller, destination);
    assert.equal(calls, 1);
    now = 11 * 60_000;
    await service.list(seller, destination);
    assert.equal(calls, 2);
  });
  it('finds a desk of the wilaya, even outside the commune', async () => {
    const service = new ShopDeskService(async () => desks, place);
    assert.equal((await service.find(seller, destination, '16201'))?.name, 'Agence Rouiba');
    assert.equal(await service.find(seller, destination, '99999'), null);
  });
});
