import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { SellerOrder } from '@atlas/contracts';
import type { Pool } from 'pg';

import { CourierService, ParcelError, parcelDeskId } from '../src/couriers/courier-service.js';
import {
  CourierError,
  ecotrack,
  readStatus,
  validEcotrackHost,
  yalidine,
  type CourierAccount,
  type CourierParcel,
  type HttpFetch,
} from '../src/couriers/couriers.js';

/** A fake courier: records each request and answers with the next prepared response. */
function fakeCourier(...answers: { status: number; body?: unknown }[]) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fetcher: HttpFetch = async (url, init) => {
    calls.push({ url, init });
    const answer = answers.shift() ?? { status: 500 };
    return new Response(answer.body === undefined ? '' : JSON.stringify(answer.body), {
      status: answer.status,
    });
  };
  return { calls, fetcher };
}

const parcel: CourierParcel = {
  reference: 'a1b2c3d4-0000-4000-8000-000000000001',
  recipientName: 'Amina Ben Ali',
  phone: '0555 12 34 56',
  address: '12 rue des Oliviers',
  wilayaCode: '16',
  wilayaName: 'Alger',
  communeName: 'Bab Ezzouar',
  amountDzd: 13000,
  products: 'Friteuse sans huile 5 L × 1',
  note: 'Sonner deux fois',
  stopDesk: null,
};
const yalidineAccount: CourierAccount = {
  provider: 'yalidine',
  host: null,
  fromWilayaName: 'Blida',
  credentials: { apiId: 'id-123', token: 'secret-token' },
};
const ecotrackAccount: CourierAccount = {
  provider: 'ecotrack',
  host: 'dhd.ecotrack.dz',
  fromWilayaName: null,
  credentials: { token: 'bearer-token' },
};
const refused = (code: string) => (error: unknown) =>
  error instanceof CourierError && error.code === code;

describe('Yalidine', () => {
  it('creates a parcel with the documented fields and reads tracking and label', async () => {
    const { calls, fetcher } = fakeCourier({
      status: 200,
      body: {
        [parcel.reference]: {
          success: true,
          order_id: parcel.reference,
          tracking: 'yal-ABC123',
          label: 'https://yalidine.app/app/bordereau.php?tracking=yal-ABC123',
          message: '',
        },
      },
    });
    const created = await yalidine(fetcher).create(yalidineAccount, parcel);
    assert.deepEqual(created, {
      tracking: 'yal-ABC123',
      labelUrl: 'https://yalidine.app/app/bordereau.php?tracking=yal-ABC123',
    });
    const [request] = calls;
    assert.equal(request?.url, 'https://api.yalidine.app/v1/parcels/');
    assert.equal(request?.init.redirect, 'error');
    const headers = request?.init.headers as Record<string, string>;
    assert.equal(headers['X-API-ID'], 'id-123');
    assert.equal(headers['X-API-TOKEN'], 'secret-token');
    const [sent] = JSON.parse(String(request?.init.body)) as Record<string, unknown>[];
    assert.equal(sent?.['firstname'], 'Amina');
    assert.equal(sent?.['familyname'], 'Ben Ali');
    assert.equal(sent?.['to_commune_name'], 'Bab Ezzouar');
    assert.equal(sent?.['from_wilaya_name'], 'Blida');
    assert.equal(sent?.['price'], 13000);
    assert.equal(sent?.['is_stopdesk'], false);
    assert.equal('stopdesk_id' in (sent ?? {}), false);
  });
  it('lists the offices of a wilaya and sends a stop-desk parcel to the office commune', async () => {
    const { calls, fetcher } = fakeCourier(
      {
        status: 200,
        body: {
          has_more: false,
          data: [
            {
              center_id: 160101,
              name: 'Agence Bab Ezzouar',
              address: 'Cité 5 juillet',
              commune_name: 'Bab Ezzouar',
            },
            { center_id: 'bad id!', name: 'x', commune_name: 'y' },
            { center_id: 160102, name: '', commune_name: 'Kouba' },
          ],
        },
      },
      {
        status: 200,
        body: { [parcel.reference]: { success: true, tracking: 'yal-SD1', label: null } },
      },
    );
    const courier = yalidine(fetcher);
    const desks = await courier.stopDesks(yalidineAccount, '16');
    assert.deepEqual(desks, [
      {
        id: '160101',
        name: 'Agence Bab Ezzouar',
        address: 'Cité 5 juillet',
        communeName: 'Bab Ezzouar',
      },
    ]);
    assert.equal(calls[0]?.url, 'https://api.yalidine.app/v1/centers/?wilaya_id=16');
    await courier.create(yalidineAccount, {
      ...parcel,
      communeName: 'Alger Centre',
      stopDesk: { id: '160101', communeName: 'Bab Ezzouar' },
    });
    const [sent] = JSON.parse(String(calls[1]?.init.body)) as Record<string, unknown>[];
    assert.equal(sent?.['is_stopdesk'], true);
    assert.equal(sent?.['stopdesk_id'], '160101');
    assert.equal(sent?.['to_commune_name'], 'Bab Ezzouar');
  });
  it('reports the courier message when it refuses a parcel', async () => {
    const { fetcher } = fakeCourier({
      status: 200,
      body: { [parcel.reference]: { success: false, message: 'Commune introuvable' } },
    });
    await assert.rejects(
      yalidine(fetcher).create(yalidineAccount, parcel),
      (error: unknown) =>
        error instanceof CourierError &&
        error.code === 'REJECTED' &&
        error.courierMessage === 'Commune introuvable',
    );
  });
  it('checks credentials, and tells refused keys from an outage', async () => {
    await yalidine(fakeCourier({ status: 200, body: { data: [] } }).fetcher).check(yalidineAccount);
    await assert.rejects(
      yalidine(fakeCourier({ status: 401 }).fetcher).check(yalidineAccount),
      refused('CREDENTIALS_REFUSED'),
    );
    await assert.rejects(
      yalidine(fakeCourier({ status: 503 }).fetcher).check(yalidineAccount),
      refused('UNAVAILABLE'),
    );
    const down: HttpFetch = async () => {
      throw new TypeError('fetch failed');
    };
    await assert.rejects(yalidine(down).check(yalidineAccount), refused('UNAVAILABLE'));
  });
  it('reads the last status and knows when a parcel is finished', async () => {
    const reading = (status: string) =>
      yalidine(
        fakeCourier({ status: 200, body: { data: [{ last_status: status }] } }).fetcher,
      ).status(yalidineAccount, 'yal-ABC123');
    assert.deepEqual(await reading('Sorti en livraison'), {
      status: 'Sorti en livraison',
      stage: 'OUT_FOR_DELIVERY',
      final: false,
    });
    assert.deepEqual(await reading('Livré'), { status: 'Livré', stage: 'DELIVERED', final: true });
    assert.deepEqual(await reading('Retourné au vendeur'), {
      status: 'Retourné au vendeur',
      stage: 'RETURNED',
      final: true,
    });
  });
});

describe('Status stages', () => {
  it('maps Yalidine wording to stages, accents and case aside', () => {
    const cases: [string, string, boolean][] = [
      ['Pas encore expédié', 'PENDING', false],
      ['Pas encore ramassé', 'PENDING', false],
      ['Expédié', 'IN_TRANSIT', false],
      ['Reçu à Wilaya', 'IN_TRANSIT', false],
      ['SORTI EN LIVRAISON', 'OUT_FOR_DELIVERY', false],
      ['Echèc livraison', 'ATTEMPT_FAILED', false],
      ['Tentative échouée', 'ATTEMPT_FAILED', false],
      // Back at the centre is not the end: the parcel still goes back to the seller.
      ['Retourné au centre', 'RETURNING', false],
      ['Retourné au vendeur', 'RETURNED', true],
      ['Annulé', 'CANCELLED', true],
      ['Colis abandonné', 'OTHER', true],
      ['En attente du client', 'OTHER', false],
    ];
    for (const [status, stage, final] of cases)
      assert.deepEqual(readStatus('yalidine', status), { status, stage, final }, status);
  });
  it('maps EcoTrack keys and keeps unknown ones readable', () => {
    assert.equal(readStatus('ecotrack', 'en_livraison').stage, 'OUT_FOR_DELIVERY');
    assert.equal(readStatus('ecotrack', 'return_asked').final, false);
    assert.equal(readStatus('ecotrack', 'retour_recu').final, true);
    assert.deepEqual(readStatus('ecotrack', 'nouveau_statut'), {
      status: 'nouveau_statut',
      stage: 'OTHER',
      final: false,
    });
    assert.equal(readStatus('yalidine', 'x'.repeat(300)).status.length, 120);
  });
});

describe('EcoTrack', () => {
  it('creates an order on the courier’s own host with a bearer token', async () => {
    const { calls, fetcher } = fakeCourier({
      status: 200,
      body: { success: true, tracking: 'ECO-998877' },
    });
    const created = await ecotrack(fetcher).create(ecotrackAccount, parcel);
    assert.deepEqual(created, { tracking: 'ECO-998877', labelUrl: null });
    const [request] = calls;
    assert.equal(request?.url, 'https://dhd.ecotrack.dz/api/v1/create/order');
    assert.equal(
      (request?.init.headers as Record<string, string>)['authorization'],
      'Bearer bearer-token',
    );
    const sent = JSON.parse(String(request?.init.body)) as Record<string, unknown>;
    assert.equal(sent['code_wilaya'], 16);
    assert.equal(sent['telephone'], '0555123456');
    assert.equal(sent['remarque'], 'Sonner deux fois');
    assert.equal(sent['type'], 1);
  });
  it('accepts the tracking number under data (field not confirmed by the courier)', async () => {
    const { fetcher } = fakeCourier({
      status: 200,
      body: { success: true, data: { tracking: 'ECO-1' } },
    });
    assert.equal((await ecotrack(fetcher).create(ecotrackAccount, parcel)).tracking, 'ECO-1');
  });
  it('only ever calls an ecotrack.dz subdomain', async () => {
    assert.equal(validEcotrackHost('dhd.ecotrack.dz'), true);
    for (const host of ['evil.com', 'ecotrack.dz.evil.com', 'a.b.ecotrack.dz', 'localhost']) {
      assert.equal(validEcotrackHost(host), false, host);
    }
    const { calls, fetcher } = fakeCourier({ status: 200 });
    await assert.rejects(
      ecotrack(fetcher).check({ ...ecotrackAccount, host: 'internal.example' }),
      refused('CREDENTIALS_REFUSED'),
    );
    assert.equal(calls.length, 0);
  });
  it('reads the last activity as the status', async () => {
    const { fetcher } = fakeCourier({
      status: 200,
      body: { activity: [{ status: 'en_livraison' }, { status: 'livred' }] },
    });
    assert.deepEqual(await ecotrack(fetcher).status(ecotrackAccount, 'ECO-1'), {
      status: 'livred',
      stage: 'DELIVERED',
      final: true,
    });
  });
});

describe('Parcels', () => {
  it('never sends a test order to a real courier', async () => {
    const courierCalls: string[] = [];
    const pool = { query: async () => ({ rows: [], rowCount: 0 }) } as unknown as Pool;
    const service = new CourierService(pool, Buffer.alloc(32, 7), () => ({
      check: async () => {
        courierCalls.push('check');
      },
      rates: async () => ({ fetched: {}, pending: [] }),
      create: async () => {
        courierCalls.push('create');
        return { tracking: 'yal-1', labelUrl: null };
      },
      status: async () => null,
      stopDesks: async () => [],
    }));
    const order = {
      id: parcel.reference,
      status: 'ACCEPTED',
      dataClass: 'synthetic',
      snapshot: { sellerId: 'a1b2c3d4-0000-4000-8000-000000000002' },
    } as unknown as SellerOrder;
    await assert.rejects(
      service.createParcel(order, 'user', 'yalidine', 'corr'),
      (error: unknown) => error instanceof ParcelError && error.code === 'ORDER_STATE',
    );
    assert.deepEqual(courierCalls, []);
  });
});

describe('The customer office (livraison simple)', () => {
  const snapshot = {
    deliveryRate: {
      mode: 'STOP_DESK',
      desk: { id: '160101', name: 'A', address: null, communeName: 'B', provider: 'yalidine' },
    },
  } as unknown as SellerOrder['snapshot'];
  it('ships to the office the customer picked when the seller names none', () => {
    assert.equal(parcelDeskId('yalidine', undefined, snapshot), '160101');
  });
  it('lets the seller name another office', () => {
    assert.equal(parcelDeskId('yalidine', '160202', snapshot), '160202');
  });
  it('never sends a Yalidine office to another courier', () => {
    assert.equal(parcelDeskId('ecotrack', undefined, snapshot), undefined);
  });
  it('sends no office for home delivery', () => {
    const home = { deliveryRate: { mode: undefined } } as unknown as SellerOrder['snapshot'];
    assert.equal(parcelDeskId('yalidine', undefined, home), undefined);
  });
});
